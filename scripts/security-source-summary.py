"""Publish only counts, rule identifiers and tool versions from CI scanners."""

import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path


def safe_version(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?", value):
        raise ValueError("invalid version")
    return value


def audit_summary():
    version = safe_version(subprocess.check_output(["npm", "--version"], text=True).strip())
    scan = subprocess.run(
        ["npm", "audit", "--json", "--audit-level=info", "--package-lock-only",
         "--include=dev", "--include=optional", "--include=peer",
         "--ignore-scripts", "--registry=https://registry.npmjs.org"],
        capture_output=True, text=True, check=False,
    )
    report = json.loads(scan.stdout)
    counts = report["metadata"]["vulnerabilities"]
    levels = ("info", "low", "moderate", "high", "critical")
    if (report["auditReportVersion"] != 2 or report.get("error")
            or report["metadata"]["dependencies"]["total"] < 1
            or any(type(counts[level]) is not int or counts[level] < 0 for level in levels)
            or sum(counts[level] for level in levels) != counts["total"]
            or counts["total"] != len(report["vulnerabilities"])
            or scan.returncode != int(counts["total"] > 0)):
        raise ValueError("incomplete registry audit")

    state = "findings" if counts["total"] else "clean"
    lines = [f"npm {version} advisory check **{state}**", "",
             ", ".join(f"{level} {counts[level]}" for level in levels)]
    # npm also lists indirect relationships as package names. Publish only advisory IDs.
    ids = set()
    for vulnerability in report["vulnerabilities"].values():
        for cause in vulnerability["via"]:
            if isinstance(cause, dict):
                match = re.fullmatch(r"https://github\.com/advisories/(GHSA-[a-z0-9]{4}(?:-[a-z0-9]{4}){2})", cause.get("url", ""))
                if match:
                    ids.add(match[1])
    if ids:
        lines.extend(["", ", ".join(sorted(ids))])
    return lines


def codeql_summary(directory):
    # This workflow asks for exactly one language and one database.
    files = list(Path(directory).glob("*.sarif"))
    if len(files) != 1:
        raise ValueError("missing or ambiguous CodeQL report")
    report = json.loads(files[0].read_text())
    run, = report["runs"]
    driver = run["tool"]["driver"]
    version = safe_version(driver.get("semanticVersion") or driver["version"])
    if (report["version"] != "2.1.0" or driver["name"] not in ("CodeQL", "CodeQL command-line toolchain")
            or any(invocation.get("executionSuccessful") is False for invocation in run.get("invocations", []))
            or not isinstance(run["results"], list)):
        raise ValueError("incomplete CodeQL analysis")

    rules = {}
    for component in [driver, *run["tool"].get("extensions", [])]:
        for rule in component.get("rules", []):
            rules[rule["id"]] = rule
    if not any(rule_id.startswith("js/") for rule_id in rules):
        raise ValueError("missing JavaScript rules")
    counts = Counter()
    for result in run["results"]:
        rule_id = result["ruleId"]
        if not re.fullmatch(r"js/[a-zA-Z0-9_./-]{1,120}", rule_id):
            raise ValueError("unexpected CodeQL rule ID")
        rule = rules[rule_id]
        level = result.get("level", rule.get("defaultConfiguration", {}).get("level", "warning"))
        if level not in ("none", "note", "warning", "error"):
            raise ValueError("invalid severity")
        score = rule.get("properties", {}).get("security-severity")
        if score is not None:
            numeric = float(score)
            if not 0 <= numeric <= 10:
                raise ValueError("invalid security severity")
            if numeric > 0:
                level = next(label for threshold, label in
                             [(9, "critical"), (7, "high"), (4, "medium"), (0, "low")]
                             if numeric >= threshold)
        counts[rule_id, level] += 1
    state = "findings" if counts else "clean"
    lines = [f"CodeQL {version} JavaScript check **{state}**", ""]
    lines.extend(f"- `{rule}` ({level}), {count}" for (rule, level), count in sorted(counts.items()))
    return lines


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["audit"]:
            summary = audit_summary()
        elif len(sys.argv) == 3 and sys.argv[1] == "codeql":
            summary = codeql_summary(sys.argv[2])
        else:
            raise ValueError("unknown scan")
        print("\n".join(summary), end="\n\n")
    except (KeyError, IndexError, AttributeError, ValueError, TypeError, OSError, subprocess.SubprocessError):
        print("Inspection **incomplete**. The scanner or its report could not be verified.")
        sys.exit(1)
