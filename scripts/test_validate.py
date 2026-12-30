"""Regression tests for the local validation contract. No live services."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import unittest
from unittest.mock import patch
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class Validation(unittest.TestCase):
    def cli(self, *args, code=0):
        proc = subprocess.run([sys.executable, str(ROOT / "validate.py"), *args, "--json"],
                              cwd=ROOT / "scripts", text=True, capture_output=True)
        self.assertEqual(proc.returncode, code, proc.stderr)
        return json.loads(proc.stdout)

    def test_plans(self):
        def plan(*args):
            report = self.cli(*args, "--plan")
            self.assertEqual(report["status"], "planned")
            return [item["name"] for item in report["checks"]]

        quality = ("input-validation lint prettier architecture duplication python-quality "
                   "cli-quality semgrep runtime-credentials logging-guard utf8 dependency-cooldown "
                   "template-provenance spec-overview spec-workflow opentofu").split()
        base = ["secret-scan", "typecheck", "ty", *quality, "pytest", "tests"]
        audits = ["supply-chain-audit", "prod-audit", "uv-audit"]
        self.assertEqual(plan(), base)
        self.assertEqual(plan("quick"), ["typecheck", "ty"])
        self.assertEqual(plan("full"), [*base, *audits, "e2e"])
        self.assertEqual(plan("commit"), [*base, "continuity", *audits, "commit-push"])
        self.assertEqual(plan("precommit"), ["secret-scan", "typecheck", "architecture", "duplication"])
        self.assertEqual(plan("prepush"), ["secret-scan", "lint", "python-quality"])
        self.assertEqual(plan("quality"), quality)
        self.assertEqual(plan("test"), ["pytest", "tests"])
        self.assertEqual(plan("secret"), ["secret-scan"])
        for name in ("continuity", "e2e"):
            self.assertEqual(plan(name), [name])
        self.assertEqual(plan("partial", "lint", "typecheck", "lint"), ["lint", "typecheck"])
        self.assertEqual({c["name"] for c in self.cli("--list")["checks"]},
                         {*base, *audits, "continuity", "e2e"})

    def test_invalid_selection(self):
        for args in [("partial",), ("partial", "commit-push"), ("quick", "lint"),
                     ("partial", "spec-workflow", "unknown"), ("typo",)]:
            self.assertTrue(self.cli(*args, code=2)["error"])

    def test_real_local_checks(self):
        report = self.cli("partial", "spec-workflow", "spec-overview", "template-provenance")
        self.assertEqual([x["status"] for x in report["checks"]], ["passed"] * 3)

    def test_failure_does_not_skip_independent_checks(self):
        import validate
        with tempfile.TemporaryDirectory() as tmp, patch.object(validate, "ROOT", Path(tmp)):
            feature = Path(tmp, "specs/001-example")
            feature.mkdir(parents=True)
            (feature / "tasks.md").touch()
            results = validate.execute("partial", ["spec-workflow", "opentofu"])
            self.assertIn("research.md", results[0]["error"])
            self.assertEqual(results[1]["status"], "skipped")
            for name in ("clarify.md", "research.md"):
                (feature / name).touch()
            self.assertEqual(validate.execute("partial", ["spec-workflow"])[0]["status"], "passed")

    def test_worker_type_gate(self):
        import validate
        for error in (FileNotFoundError("ty missing"), RuntimeError("type error")):
            with self.subTest(error=error), patch.object(validate, "run", side_effect=error) as run:
                result = validate.execute("quick", ["ty"])[0]
                run.assert_called_once_with("uv", "run", "--locked", "ty", "check", "src", "tests",
                                            cwd=ROOT / "worker")
                self.assertEqual(result["status"], "failed")
                self.assertEqual(result["error"], str(error))

    def test_quick_rejects_missing_annotations_when_ty_passes(self):
        import validate

        def gate(*args, cwd=None, **kwargs):
            if "ruff" in args:
                self.assertEqual(cwd, ROOT / "worker")
                self.assertEqual(args, ("uv", "run", "--locked", "ruff", "check", "--select",
                                        "ANN", "--ignore", "ANN401", "src", "tests"))
                raise RuntimeError("ANN001 missing parameter annotation")

        with patch.object(validate, "run", side_effect=gate):
            results = validate.execute("quick", validate.PHASES["quick"])
        self.assertEqual(results[0]["status"], "passed")
        self.assertEqual(results[1]["status"], "failed")
        self.assertIn("ANN001", results[1]["error"])

    def test_missing_tools_block(self):
        import validate
        with patch.object(validate.shutil, "which", return_value=None):
            results = validate.execute("partial", ["ty", "pytest", "prettier", "e2e", "prod-audit"])
            self.assertEqual([r["status"] for r in results], ["failed"] * 5)

    def test_audit_failure_blocks(self):
        import validate
        with patch.object(validate.subprocess, "run", return_value=subprocess.CompletedProcess(
                [], 1, stdout='{"metadata":{"vulnerabilities":{"total":1}},"vulnerabilities":{"next":{}}}')):
            with patch.object(validate.shutil, "which", return_value="pnpm"):
                result = validate.execute("full", ["prod-audit"])[0]
        self.assertEqual(result["status"], "failed")
        self.assertIn("next", result["error"])

    def test_audit_reports_fix_cooldown(self):
        import validate
        from datetime import datetime, timezone
        fixes = {"old": {"name": "first", "version": "1.0.0"},
                 "new": {"name": "second", "version": "2.0.0", "isSemVerMajor": True},
                 "none": False}
        report = {"vulnerabilities": {key: {"fixAvailable": fix} for key, fix in fixes.items()}}
        times = {"1.0.0": "2020-01-01T00:00:00Z", "2.0.0": datetime.now(timezone.utc).isoformat()}
        with patch.object(validate.shutil, "which", return_value="pnpm"), \
                patch.object(validate.subprocess, "run", return_value=subprocess.CompletedProcess(
                    [], 1, stdout=json.dumps(report))), patch.object(validate, "run", return_value=json.dumps(times)):
            error = validate.execute("full", ["prod-audit"])[0]["error"]
        self.assertIn("normal min release date", error)
        self.assertIn("release date skip", error)
        self.assertIn("second@2.0.0", error)
        self.assertIn("semver-major", error)
        self.assertIn("No fix available", error)

    def test_unexpected_audit_output_does_not_abort_validation(self):
        import validate
        for output in ("null", "not JSON", '{"vulnerabilities":null}'):
            with self.subTest(output=output), patch.object(validate.shutil, "which", return_value="pnpm"), \
                    patch.object(validate.subprocess, "run", return_value=subprocess.CompletedProcess(
                        [], 1, stdout=output)):
                results = validate.execute("partial", ["prod-audit", "spec-workflow"])
                self.assertEqual([r["status"] for r in results], ["failed", "passed"])
                self.assertIn("audit exited 1", results[0]["error"])

    def test_commit_is_blocked_after_failure(self):
        import validate
        with patch.object(validate.shutil, "which", return_value=None), patch("builtins.input") as prompt:
            results = validate.execute("commit", ["typecheck", "commit-push"])
            prompt.assert_not_called()
            self.assertEqual(results[-1]["status"], "skipped")

    def test_no_specs(self):
        import validate
        with tempfile.TemporaryDirectory() as tmp, patch.object(validate, "ROOT", Path(tmp)):
            self.assertIn("specs", validate.execute("e2e", ["e2e"])[0]["error"])

    def test_pnpm_and_hooks(self):
        scripts = json.loads((ROOT / "package.json").read_text())["scripts"]
        for phase in ("all", "full", "precommit", "prepush", "quick"):
            key = "validate" if phase == "all" else f"validate:{phase}"
            self.assertEqual(scripts[key], f"python validate.py {phase}")
        for path in ("validate.sh", ".githooks/run-validate.sh"):
            self.assertNotIn("pwsh", (ROOT / path).read_text())

    def test_runtime_document_contract(self):
        self.assertEqual(self.cli("partial", "runtime-credentials")["status"], "passed")

    def test_subprocess_failure_json(self):
        import os
        with tempfile.TemporaryDirectory() as tmp:
            proc = subprocess.run([sys.executable, str(ROOT / "validate.py"), "partial", "typecheck",
                                   "spec-workflow", "--json"], cwd=tmp, text=True, capture_output=True,
                                  env={**os.environ, "PATH": tmp})
        self.assertEqual(proc.returncode, 1)
        report = json.loads(proc.stdout)
        self.assertEqual(report["status"], "failed")
        self.assertEqual([x["status"] for x in report["checks"]], ["failed", "passed"])
        self.assertIn("pnpm", report["checks"][0]["error"])

    @unittest.skipUnless(shutil.which("powershell") or shutil.which("pwsh"), "PowerShell unavailable")
    def test_powershell_arguments(self):
        shell = shutil.which("powershell") or shutil.which("pwsh")
        for args, mode in [(["--list"], "list"), (["--plan"], "all"),
                           (["-Phase", "quick", "--plan"], "quick")]:
            with self.subTest(args=args):
                proc = subprocess.run([shell, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
                                       str(ROOT / "validate.ps1"), *args, "--json"],
                                      text=True, capture_output=True)
                self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
                self.assertEqual(json.loads(proc.stdout)["mode"], mode)

    @unittest.skipUnless(shutil.which("powershell") or shutil.which("pwsh"), "PowerShell unavailable")
    def test_legacy_wrappers_require_python(self):
        import os
        shell = shutil.which("powershell") or shutil.which("pwsh")
        for path in ("validate.ps1", "scripts/validate-runtime-credentials.ps1"):
            with self.subTest(path=path), tempfile.TemporaryDirectory() as tmp:
                proc = subprocess.run([shell, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
                                       str(ROOT / path), "--help"], env={**os.environ, "PATH": tmp},
                                      text=True, capture_output=True)
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn("python", proc.stderr.lower())
