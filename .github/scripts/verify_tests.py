#!/usr/bin/env python3
"""Fail the build when tests were skipped, missing, failing or never ran.

Testcontainers classes use @Testcontainers(disabledWithoutDocker = true), which
silently skips them when Docker is absent. In CI that would hide the migration
and persistence tests, so any skipped test is treated as a failure here.
"""
import glob
import sys
import xml.etree.ElementTree as ET

REPORT_GLOB = "target/surefire-reports/TEST-*.xml"
REQUIRED_CLASSES = [
    "dev.sketchizi.auth.AuthSecurityIntegrationTest",
    "dev.sketchizi.workspace.WorkspacePersistenceIntegrationTest",
    "dev.sketchizi.workspace.WorkspaceControllerSecurityTest",
    "dev.sketchizi.workspace.WorkspaceFileSplitIntegrationTest",
    "dev.sketchizi.workspace.WorkspaceFileCompatibilityIntegrationTest",
    "dev.sketchizi.workspace.WorkspaceDocumentSplitAssembleTest",
    "dev.sketchizi.workspace.WorkspaceEntitlementsIntegrationTest",
    "dev.sketchizi.auth.role.UserLoginPersistenceIntegrationTest",
    "dev.sketchizi.ai.security.IdentityAssertionAdminEmailTest",
]


def main() -> int:
    files = sorted(glob.glob(REPORT_GLOB))
    if not files:
        print(f"ERROR: no surefire reports found at {REPORT_GLOB}; tests did not run.")
        return 1

    totals = {"tests": 0, "failures": 0, "errors": 0, "skipped": 0}
    per_class = {}
    for path in files:
        suite = ET.parse(path).getroot()
        name = suite.get("name", path)
        row = {key: int(suite.get(key, 0) or 0) for key in totals}
        # Count <skipped/> children as well, in case the attribute is absent.
        child_skips = sum(1 for _ in suite.iter("skipped"))
        row["skipped"] = max(row["skipped"], child_skips)
        per_class[name] = row
        for key in totals:
            totals[key] += row[key]

    print(f"{'class':75} tests fail err skip")
    for name, row in sorted(per_class.items()):
        print(f"{name:75} {row['tests']:5} {row['failures']:4} {row['errors']:3} {row['skipped']:4}")
    print(f"TOTAL: {totals}")

    problems = []
    if totals["tests"] == 0:
        problems.append("zero tests executed")
    if totals["failures"] or totals["errors"]:
        problems.append(f"{totals['failures']} failures and {totals['errors']} errors")
    if totals["skipped"]:
        problems.append(f"{totals['skipped']} skipped tests (Docker/Testcontainers must run in CI)")
    for required in REQUIRED_CLASSES:
        row = per_class.get(required)
        if row is None:
            problems.append(f"required class did not report: {required}")
        elif row["tests"] - row["skipped"] <= 0:
            problems.append(f"required class executed no tests: {required}")

    if problems:
        print("\nCI guard FAILED:")
        for problem in problems:
            print(f" - {problem}")
        return 1
    print("\nCI guard passed: no skipped, failing or missing tests.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
