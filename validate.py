#!/usr/bin/env python3
"""Project validation. Run python validate.py --help for selection syntax."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import tomllib

ROOT = Path(__file__).resolve().parent
QUICK = ["typecheck", "ty"]
QUALITY = [
    "input-validation", "lint", "prettier", "architecture", "duplication",
    "python-quality", "cli-quality", "semgrep", "runtime-credentials", "logging-guard",
    "utf8", "dependency-cooldown", "template-provenance", "spec-overview",
    "spec-workflow", "opentofu",
]
TEST = ["pytest", "tests"]
ALL = ["secret-scan", *QUICK, *QUALITY, *TEST]
AUDITS = ["supply-chain-audit", "prod-audit", "uv-audit"]
PHASES = {
    "quick": QUICK,
    "all": ALL,
    "full": [*ALL, *AUDITS, "e2e"],
    "precommit": ["secret-scan", "typecheck", "architecture", "duplication"],
    "prepush": ["secret-scan", "lint", "python-quality"],
    "secret": ["secret-scan"],
    "quality": QUALITY,
    "test": TEST,
    "continuity": ["continuity"],
    "e2e": ["e2e"],
    "commit": [*ALL, "continuity", *AUDITS, "commit-push"],
}
CHECKS = [*PHASES["full"], "continuity"]


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(*args, cwd=None, env=None, capture=False):
    executable = shutil.which(args[0])
    require(executable, f"{args[0]} not found on PATH")
    proc = subprocess.run(
        [executable, *args[1:]], cwd=cwd or ROOT, env=env,
        stdout=subprocess.PIPE if capture else sys.stderr,
        stderr=sys.stderr, encoding="utf-8", errors="replace",
    )
    if proc.returncode:
        if capture and proc.stdout:
            print(proc.stdout, file=sys.stderr)
        raise RuntimeError(f"{' '.join(args)} exited {proc.returncode}")
    return proc.stdout


def git(*args):
    return run("git", *args, capture=True)


def text(name):
    return (ROOT / name).read_text(encoding="utf-8-sig")


def utf8():
    extensions = set((".c .cc .cfg .conf .cpp .cs .css .csv .env .example .gitignore .html .java "
                      ".js .json .jsx .mjs .md .mts .ps1 .py .rb .sh .sql .svg .toml .ts .tsx .txt "
                      ".yaml .yml .dockerignore .editorconfig .eslintignore .eslintrc .gitattributes "
                      ".npmignore .prettierignore").split())
    paths = set()
    for args in [("diff", "--name-only", "-z"), ("diff", "--cached", "--name-only", "-z"),
                 ("ls-files", "--others", "--exclude-standard", "-z")]:
        paths.update(git(*args).split("\0"))
    invalid = []
    for name in sorted(paths):
        path = ROOT / name
        if path.is_file() and (path.suffix.lower() in extensions or path.name.lower() in extensions):
            try:
                path.read_bytes().decode("utf-8")
            except UnicodeDecodeError:
                invalid.append(name)
    require(not invalid, f"invalid UTF-8: {', '.join(invalid)}")


def cooldown():
    require(re.search(r"(?m)^\s*minimumReleaseAge:\s*4320\s*(?:#.*)?$", text("pnpm-workspace.yaml")),
            "set minimumReleaseAge: 4320 in pnpm-workspace.yaml")
    pin = json.loads(text("package.json"))["packageManager"]
    version = run("pnpm", "--version", capture=True).strip()
    require(pin == f"pnpm@{version}", f"expected {pin}, got pnpm@{version}")
    worker = tomllib.loads(text("worker/pyproject.toml"))
    require(worker["tool"]["uv"].get("exclude-newer") == "1 week",
            'set [tool.uv] exclude-newer = "1 week" in worker/pyproject.toml')
    run("uv", "--version")
    require("--exclude-newer" in run("uv", "lock", "--help", capture=True),
            "upgrade uv for --exclude-newer support")


def provenance():
    origin = json.loads(text(".template-origin.json"))
    version = text("TEMPLATE_VERSION.md")
    sha = origin["recordedUpstreamTemplateCommit"]
    short = origin["recordedUpstreamTemplateShortCommit"]
    require(re.fullmatch("[0-9a-f]{40}", sha, re.I), "invalid upstream commit")
    require(re.fullmatch("[0-9a-f]{7,12}", short, re.I), "invalid short commit")
    for label, value in [("Template repo", origin["templateRepoUrl"]),
                         ("Default branch", origin["templateDefaultBranch"]),
                         ("Recorded upstream template commit", sha), ("Short commit", short),
                         ("Recorded at", origin["templateRecordedAt"]),
                         ("Version label", origin["templateVersionLabel"])]:
        require(value and f"- {label}: `{value}`" in version,
                f"sync {label} in TEMPLATE_VERSION.md with .template-origin.json")
    try:
        git("rev-parse", "--verify", f"{sha}^{{commit}}")
    except RuntimeError:
        print("Upstream commit not in local history; keeping shipped baseline", file=sys.stderr)


def spec_workflow():
    errors = []
    for feature in (ROOT / "specs").glob("[0-9][0-9][0-9]-*"):
        planned = (feature / "contracts").is_dir() or any(
            (feature / f"{name}.md").is_file() for name in ("plan", "data-model", "tasks", "quickstart"))
        researched = (feature / "research.md").is_file()
        if (planned or researched) and not (feature / "clarify.md").is_file():
            errors.append(f"{feature.name}: missing clarify.md")
        if planned and not researched:
            errors.append(f"{feature.name}: missing research.md")
    require(not errors, "; ".join(errors))


def infrastructure():
    source = ROOT / "infra/azure"
    run("tofu", "version")
    run("tofu", "-chdir=infra/azure", "fmt", "-check", "-recursive")
    with tempfile.TemporaryDirectory() as tmp:
        work = shutil.copytree(source, Path(tmp) / "azure", ignore=shutil.ignore_patterns(".terraform"))
        (work / "backend.tf").unlink(missing_ok=True)
        for folder in (work, work / "bootstrap"):
            run("tofu", "init", "-backend=false", "-input=false", "-reconfigure", cwd=folder)
            run("tofu", "validate", cwd=folder)


def continuity():
    files = ["--name-only", "--", "CONTINUE.md", "CONTINUE_LOG.md"]
    if git("diff", "--cached", *files):
        run("pnpm", "run", "continuity:update")
        require(not git("diff", *files), "review and stage refreshed continuity files")
    else:
        run("node", "scripts/update-continuity.mjs", "--check")


def vitest():
    env = os.environ.copy()
    if not any(env.get(key, "").strip() for key in ("APP_DATABASE_URL", "DATABASE_URL")):
        env["DATABASE_URL"] = "postgresql://localhost:55432/business_app_starter_e2e_test"
    run("pnpm", "run", "prisma:generate", env=env)
    run("pnpm", "test", env=env)


def playwright():
    require(any(path.is_file() for folder in ("e2e", "tests/e2e")
                for pattern in ("*.spec.ts", "*.spec.tsx", "*.e2e.ts", "*.e2e.tsx")
                for path in (ROOT / folder).rglob(pattern)), "Playwright E2E specs are required")
    run("pnpm", "run", "test:e2e", env={**os.environ, "CI": "1", "E2E_PORT": "3290"})


def audit_fixes(packages):
    try:
        age = re.search(r"(?m)^\s*minimumReleaseAge:\s*(\d+)\s*(?:#.*)?$", text("pnpm-workspace.yaml"))
        cutoff = datetime.now(timezone.utc) - timedelta(minutes=int(age[1])) if age else None
    except (OSError, ValueError, OverflowError):
        cutoff = None
    times = {}
    for package, issue in sorted(packages.items()):
        fix = issue.get("fixAvailable") if isinstance(issue, dict) else None
        if not fix:
            yield f"{package}: No fix available at all"
            continue
        if not isinstance(fix, dict) or not fix.get("name") or not fix.get("version"):
            yield f"{package}: Fix available (version not specified by pnpm audit)"
            continue
        name, version = str(fix["name"]), str(fix["version"])
        detail = "publish date unavailable"
        if cutoff and re.fullmatch(r"(?:@[\w.-]+/)?[\w][\w.-]*", name):
            try:
                if name not in times:
                    times[name] = json.loads(run("pnpm", "view", name, "time", "--json", capture=True))
                published = datetime.fromisoformat(times[name][version])
                policy = "release date skip" if published > cutoff else "normal min release date"
                detail = f"with {policy}, published {published.isoformat()}"
            except (OSError, RuntimeError, ValueError, TypeError, KeyError):
                pass  # Registry metadata is advisory; the audit failure still blocks.
        major = " [semver-major]" if fix.get("isSemVerMajor") else ""
        yield f"{package}: Fix available ({detail}) -> {name}@{version}{major}"


def production_audit():
    tool = shutil.which("pnpm")
    require(tool, "pnpm not found on PATH")
    proc = subprocess.run([tool, "audit", "--prod", "--no-optional", "--json"], cwd=ROOT,
                          stdout=subprocess.PIPE, encoding="utf-8", errors="replace")
    print(proc.stdout, file=sys.stderr)
    if proc.returncode:
        try:
            report = json.loads(proc.stdout)
        except json.JSONDecodeError:
            report = None
        packages = report.get("vulnerabilities") if isinstance(report, dict) else None
        affected = "; ".join(audit_fixes(packages)) if isinstance(packages, dict) else ""
        raise RuntimeError(f"pnpm production audit exited {proc.returncode}: {affected or 'see stderr'}")


SCRIPTS = {
    "typecheck": "typecheck", "input-validation": "validation:inputs", "lint": "lint",
    "architecture": "architecture", "duplication": "duplication", "python-quality": "quality:python",
    "cli-quality": "quality:cli", "semgrep": "semgrep",
    "logging-guard": "logging:guard",
}
LOCAL = {
    "utf8": utf8, "dependency-cooldown": cooldown, "template-provenance": provenance,
    "spec-workflow": spec_workflow, "opentofu": infrastructure, "tests": vitest,
    "continuity": continuity, "prod-audit": production_audit, "e2e": playwright,
}


def check(name, mode):
    worker = ROOT / "worker"
    if name in LOCAL:
        LOCAL[name]()
    elif name in SCRIPTS:
        run("pnpm", "run", SCRIPTS[name], env={**os.environ, "PYTHONUTF8": "1"})
    elif name == "ty":
        run("uv", "run", "--locked", "ty", "check", "src", "tests", cwd=worker)
        # ty checks untyped bodies but does not require signatures in quick mode.
        run("uv", "run", "--locked", "ruff", "check", "--select", "ANN", "--ignore", "ANN401",
            "src", "tests", cwd=worker)
    elif name == "pytest":
        run("uv", "run", name, "--version", cwd=worker)
        run("uv", "run", name, "-x", "--tb=short", "-q", cwd=worker)
    elif name == "prettier":
        require(any((ROOT / "node_modules/.bin" / exe).is_file() for exe in ("prettier", "prettier.cmd")),
                "Prettier required; run pnpm install --frozen-lockfile")
        run("pnpm", "exec", "prettier", "--check", ".")
    elif name == "runtime-credentials":
        run(sys.executable, "scripts/validate_runtime_credentials.py", "--self-test")
    elif name == "spec-overview":
        require((ROOT / "specs/OVERVIEW.md").is_file(), "run pnpm run specs:overview:update")
        run("node", "scripts/update-spec-overview.mjs", "--check")
    elif name == "uv-audit":
        require((worker / "pyproject.toml").is_file(), "worker/pyproject.toml required")
        run("uv", "audit", "--no-dev", cwd=worker)
    elif name == "supply-chain-audit":
        run("pnpm", "run", "supply-chain:audit", "-ReportPath",
            f".artifacts/supply-chain-audit/validate-{mode}.json")
    elif name == "secret-scan":
        flags = []
        for folder in (".git", "node_modules", ".next", ".artifacts", ".worktrees", "workspace",
                       "security-analysis/codeql/databases"):
            flags.extend(["--skip-dirs", folder])
        if not (os.getenv("CI") or os.getenv("GITHUB_ACTIONS")):
            flags.extend(["--skip-files", ".env"])
        run("trivy", "fs", "--scanners", "secret", "--exit-code", "1", "--no-progress", *flags, ".")
    elif name == "commit-push" and mode == "commit":
        require(sys.stdin.isatty(), "commit requires an interactive terminal")
        print("Commit message (empty cancels): ", end="", file=sys.stderr, flush=True)
        message = input().strip()
        require(message, "commit cancelled")
        branch = git("branch", "--show-current").strip()
        require(branch, "cannot push a detached HEAD")
        run("pnpm", "run", "continuity:update")
        run("git", "add", "CONTINUE.md", "CONTINUE_LOG.md")
        run("git", "add", "-A")
        run("git", "commit", "-m", message)
        run("git", "push", "origin", branch)
    else:
        raise ValueError(f"no handler for {name}")


def execute(mode, names):
    results = []
    for name in names:
        print(f"=== {name} ===", file=sys.stderr)
        result = {"name": name, "status": "passed"}
        if name == "commit-push" and any(r["status"] == "failed" for r in results):
            result.update(status="skipped", reason="validation failed")
        elif name == "opentofu" and not (ROOT / "infra/azure").is_dir():
            result.update(status="skipped", reason="infra/azure absent")
        else:
            try:
                check(name, mode)
            except (OSError, RuntimeError, ValueError, KeyError, TypeError, EOFError) as exc:
                result.update(status="failed", error=str(exc))
                print(f"{name}: {exc}", file=sys.stderr)
        results.append(result)
    return results


class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise ValueError(message)


def select(argv):
    parser = Parser(description="Run local checks (default: all). Only commit stages and pushes.",
                    allow_abbrev=False)
    parser.add_argument("mode", nargs="?", choices=[*PHASES, "partial"], type=str.lower)
    parser.add_argument("checks", nargs="*", metavar="CHECK")
    parser.add_argument("--json", action="store_true", help="emit a single JSON report")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--list", action="store_true", help="list available checks")
    group.add_argument("--plan", action="store_true", help="preview without running")
    args = parser.parse_intermixed_args(argv)
    if args.list:
        if args.mode or args.checks:
            parser.error("--list does not take a mode")
        return "list", CHECKS, "listed"
    mode = args.mode or "all"
    if mode == "partial":
        if not args.checks:
            parser.error("partial requires CHECK...; see --list")
        names = list(dict.fromkeys(args.checks))
        for name in names:
            if name not in CHECKS:
                parser.error(f"unknown check: {name}; see --list")
    else:
        if args.checks:
            parser.error("only partial accepts check names")
        names = PHASES[mode]
    return mode, names, "planned" if args.plan else None


def main(argv):
    try:
        mode, names, status = select(argv)
    except ValueError as exc:
        if "--json" in argv:
            print(json.dumps({"status": "error", "error": str(exc), "checks": []}))
        else:
            print(f"validate: {exc}", file=sys.stderr)
        return 2
    if status:
        results = [{"name": name, "status": status} for name in names]
    else:
        results = execute(mode, names)
        status = "failed" if any(r["status"] == "failed" for r in results) else "passed"
    if "--json" in argv:
        print(json.dumps({"mode": mode, "status": status, "checks": results}))
    else:
        print(f"{mode}: {status}")
        for result in results:
            print(f"  {result['name']}: {result['status']}")
    return int(status == "failed")


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
