"""Validate the Studio routing matrix against downloaded before/prototype/after reports."""
import argparse
import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STAGES = ("before", "prototype", "after")
TEMPLATES = json.loads((ROOT / 'templates.json').read_text())
EXTRA_SCENARIOS = set("""
thread-reference-invalid thread-reference-invalid-format thread-publish-review thread-publish-confirmed
guide-online-git guide-online-git-onboarding guide-persistent-git guide-persistent-git-onboarding
workspace-check-pending workspace-many-changes workspace-discard-review workspace-discard-complete
workspace-publish-review workspace-publish-complete appearance-storage-failed appearance-defaults-restored
translation-ai-draft-created cover-generation-error cover-generation-recovered delete-error-retains-document
delete-retry-complete translation-single-language dashboard-no-articles settings-activity-one-language
theme-check-failed theme-check-recovered more-oidc-account login-password-pending
page-shortcode-source page-shortcode-preview page-shortcode-returned
""".split())
EXTRA_SCENARIOS.update(f"library-{kind}-{state}"
                       for kind in ("article", "page", "collection", "thread", "topic")
                       for state in ("no-content", "parse-error", "parse-details"))
ACTION_SCENARIOS = set("""
topic-created-pending-association thread-topics-applied topic-filter-draft topic-filter-published
article-filter-draft article-filter-published delete-all-versions-review delete-all-versions-complete
""".split())
VIEWS = {(390, 844, "coarse"): "M", (768, 1024, "fine"): "T",
         (768, 1024, "coarse"): "T-touch", (1440, 900, "fine"): "D"}
assert len(set(TEMPLATES)) == len(TEMPLATES) == 44


def check_image(directory, name, viewport, full):
    path = directory / name
    if path.parent != directory:
        raise ValueError(f"Invalid screenshot filename {name}")
    with path.open("rb") as file:
        header = file.read(24)
    if header[:8] != b"\x89PNG\r\n\x1a\n" or header[12:16] != b"IHDR":
        raise ValueError(f"{name} missing PNG header")
    width, height = struct.unpack(">II", header[16:])
    if width != viewport[0] or (height < viewport[1] if full else height != viewport[1]):
        raise ValueError(f"{name} dimensions {(width, height)} differ from {viewport}")


def audit(directory, templates, required_states=()):
    report = json.loads((directory / "report.json").read_text())
    errors = list(report["errors"])
    scenario_views = {}
    image_names = set()
    keyboard_tests = 0
    keyboard_problems = []
    contexts = {}
    for row in report["records"]:
        scenario = row["name"]
        viewport = tuple(row["viewport"])
        view = VIEWS.get((*viewport, row["pointer"]))
        if not view or viewport != (row["width"], row["height"]):
            errors.append(f"{scenario}: unexpected viewport or pointer")
            continue
        if row["issues"]:
            errors.append(f"{scenario}/{view}: {row['issues']}")
        keyboard = row.get("keyboard")
        if keyboard is not None:
            keyboard_tests += 1
            if not keyboard.get("passed") or keyboard.get("issues"):
                keyboard_problems.append({"name": scenario, "view": view, "issues": keyboard.get("issues")})
        if scenario in templates and not keyboard:
            errors.append(f"{scenario}/{view}: missing keyboard observation")
        views = scenario_views.setdefault(scenario, [])
        if view in views:
            errors.append(f"{scenario}/{view}: duplicate view")
        views.append(view)
        contexts[(scenario, view)] = [row[k] for k in ("role", "lang", "theme", "timezone", "dpr", "browser", "font")]
        expected_role = "guest" if scenario == "login" else "owner"
        if scenario in templates and row["role"] != expected_role:
            errors.append(f"{scenario}/{view}: expected {expected_role}")
        for name in [row["file"], row["full"], *(item["file"] for item in row["exposures"])]:
            if name in image_names:
                errors.append(f"{name}: duplicate evidence")
            image_names.add(name)
            try:
                check_image(directory, name, viewport, name == row["full"])
            except (OSError, ValueError) as err:
                errors.append(str(err))
    for scenario in set(templates).union(scenario_views, required_states):
        missing = {"D", "M", "T"}.difference(scenario_views.get(scenario, []))
        if missing:
            errors.append(f"{scenario}: missing {sorted(missing)}")
    template_views = {f"{index:02d} {name}": scenario_views.get(name, [])
                      for index, name in enumerate(templates, 1)}
    return dict(commit=report["commit"], fixture=report["fixture"],
                templateCells=sum(len({"D", "M"}.intersection(v)) for v in template_views.values()),
                requiredTemplateCells=len(templates) * 2, templates=template_views,
                capturedScenarios=len(scenario_views), viewportRecords=len(report["records"]),
                sceneImages=len(image_names), keyboardChecks=keyboard_tests, keyboardProblems=keyboard_problems, errors=errors), contexts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--primary-only", action="store_true", help="Audit only the original 44-template capture")
    options = parser.parse_args()
    output = {"stages": {}, "crossStageDifferences": []}
    reference = None
    has_extra = not options.primary_only
    for stage in STAGES:
        summary, contexts = audit(ROOT / stage, TEMPLATES)
        if stage != "before":
            summary["errors"].extend(f"{item['name']}/{item['view']}: keyboard {item['issues']}"
                                     for item in summary["keyboardProblems"])
        if has_extra:
            for group, expected in [("extra", EXTRA_SCENARIOS), ("actions", ACTION_SCENARIOS)]:
                if group == "actions" and all(("extra/" + name, view) in contexts
                                              for name in expected for view in ("D", "M", "T")):
                    summary["extra"]["requiredScenarios"] += len(expected)
                    summary["extraIncludesActions"] = True
                    continue
                directory = ROOT / stage / group
                if not (directory / "report.json").exists():
                    summary["errors"].append(f"Missing {group}/report.json for {len(expected)} required scenarios")
                    continue
                part, part_contexts = audit(directory, (), expected)
                part["requiredScenarios"] = len(expected)
                summary[group] = part
                summary["errors"].extend(group + ": " + str(error) for error in part["errors"])
                for (name, view), context in part_contexts.items():
                    contexts[(group + "/" + name, view)] = context
        output["stages"][stage] = summary
        if reference is None:
            reference = contexts
        else:
            for key in sorted(reference.keys() | contexts.keys()):
                if reference.get(key) != contexts.get(key):
                    output["crossStageDifferences"].append([stage, *key, reference.get(key), contexts.get(key)])
    output["includesExtra"] = has_extra
    for summary in output["stages"].values():
        groups = [summary] + [summary[name] for name in ("extra", "actions") if name in summary]
        summary["totals"] = {field: sum(group[field] for group in groups)
                             for field in ("capturedScenarios", "viewportRecords", "sceneImages", "keyboardChecks")}
    target = ROOT / ("coverage-primary.json" if options.primary_only else "coverage.json")
    target.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n")
    for stage, summary in output["stages"].items():
        total = summary["totals"]
        print(f"{stage}: {summary['templateCells']}/{summary['requiredTemplateCells']} D/M template cells,"
              f" {total['capturedScenarios']} scenarios, {total['viewportRecords']} views,"
              f" {total['sceneImages']} scene images, {total['keyboardChecks']} template keyboard checks,"
              f" {len(summary['errors'])} errors")
    print(f"{len(output['crossStageDifferences'])} cross-stage context differences")
    return any(s["errors"] for s in output["stages"].values()) or bool(output["crossStageDifferences"])


if __name__ == "__main__":
    raise SystemExit(main())
