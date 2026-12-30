"""Validate the documented runtime inventory and its positive/negative fixtures."""
import argparse
from datetime import date
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
FORBIDDEN = {"migration_database_url", "graph_client_id", "graph_client_secret",
             "graph_tenant_id", "mail_default_mailbox"}


def rows(document, heading, count):
    active = False
    for raw in document.splitlines():
        line = raw.strip()
        if line.startswith("## "):
            active = line.casefold() == "## " + heading.casefold()
        if not active or not line.startswith("|") or re.match(r"^\|\s*-+\s*\|", line):
            continue
        cells = [v.strip().strip("`").strip().casefold() for v in line.strip("|").split("|")]
        if cells[0] in {"setting", "runtime", "id"}:
            continue
        if len(cells) < count:
            raise ValueError(f"{heading} requires {count} columns")
        yield cells[:count]


def validate(document):
    exceptions = {}
    for row in rows(document, "Exceptions", 7):
        key, settings, _, _, _, review, status = row
        if not all(row) or status not in {"accepted", "proposed"}:
            raise ValueError(f"incomplete or invalid exception {key}")
        if date.fromisoformat(review) < date.today():
            raise ValueError(f"expired exception {key}")
        exceptions[key] = {s.strip("`") for s in re.split(r"[,\s]+", settings)}

    def covered(setting, key, required):
        if (required or key) and setting not in exceptions.get(key, set()):
            raise ValueError(f"missing or mismatched exception for {setting}")

    inventory = list(rows(document, "Credential Inventory", 5))
    if not inventory:
        raise ValueError("missing credential inventory")
    for setting, owner, purpose, required, key in inventory:
        if not all((setting, owner, purpose, required)):
            raise ValueError(f"incomplete inventory entry for {setting}")
        covered(setting, key, owner == "shared-exception")
    for runtime, setting, key in rows(document, "Runtime Exposures", 3):
        if not runtime or not setting:
            raise ValueError("missing runtime or setting")
        covered(setting, key, runtime == "app" and setting in FORBIDDEN)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--path", type=Path, default=ROOT / "docs/runtime-credentials.md")
    args = parser.parse_args()
    if args.self_test:
        fixtures = ROOT / "scripts/testdata/runtime-credentials"
        for name in ("valid", "shared-graph-exception"):
            validate((fixtures / f"{name}.md").read_text(encoding="utf-8"))
        for name in ("missing-owner", "app-has-migration-url", "app-has-worker-graph-secret",
                     "mismatched-exception", "shared-without-exception", "expired-exception"):
            document = (fixtures / f"{name}.md").read_text(encoding="utf-8")
            try:
                validate(document)
            except ValueError:
                continue
            raise ValueError(f"expected rejection of {name}")
    validate(args.path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(str(error))
