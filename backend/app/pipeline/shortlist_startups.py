import csv
import re
from pathlib import Path

from sqlalchemy import text

from app.db import engine

SHORTLIST_CSV_PATH = Path(__file__).resolve().parents[3] / "data" / "shortlist.csv"
CSV_COLUMNS = ["keep", "your_reason", "name", "yc_slug", "batch", "team_size", "industry", "is_hiring", "one_liner", "rule_result"]

MIN_TEAM_SIZE = 5
MAX_TEAM_SIZE = 500
MIN_BATCH_YEAR = 2020
TECH_HEAVY_INDUSTRIES = {"B2B", "Engineering, Product and Design"}
TECH_HEAVY_KEYWORDS = re.compile(
    r"\b(ai|artificial intelligence|machine learning|generative|llm|developer|devtools|api|infrastructure"
    r"|saas|b2b|engineering|security|data|analytics|automation)\b",
    re.IGNORECASE,
)


def batch_year(batch: str | None) -> int:
    match = re.search(r"\d{4}", batch or "")
    return int(match.group()) if match else 0


def is_tech_heavy(startup: dict) -> bool:
    if startup["industry"] in TECH_HEAVY_INDUSTRIES:
        return True
    searchable_text = " ".join(
        [startup["industry"] or "", startup["subindustry"] or "", " ".join(startup["tags"]), startup["one_liner"] or ""]
    )
    return bool(TECH_HEAVY_KEYWORDS.search(searchable_text))


def check_shortlist_rules(startup: dict) -> tuple[bool, str]:
    team_size = startup["team_size"] or 0
    if not MIN_TEAM_SIZE <= team_size <= MAX_TEAM_SIZE:
        return False, f"Team size {team_size} is outside {MIN_TEAM_SIZE} to {MAX_TEAM_SIZE}"
    if batch_year(startup["batch"]) < MIN_BATCH_YEAR:
        return False, f"Batch {startup['batch']} is older than {MIN_BATCH_YEAR}"
    if not is_tech_heavy(startup):
        return False, f"Not tech-heavy ({startup['industry']})"
    return True, f"Tech-heavy {startup['industry']}, {team_size} people, {startup['batch']}"


def load_startups(db) -> list[dict]:
    rows = db.execute(text("""
        select organizations.name, startups.yc_slug, startups.batch, startups.team_size, startups.industry,
               startups.subindustry, startups.tags, startups.is_hiring, startups.one_liner
        from startups join organizations on organizations.id = startups.organization_id
        where startups.origin = 'yc'
    """))
    return [dict(row._mapping) for row in rows]


# Choices already made in the CSV, so writing it again (after a new sync) does not undo the review by hand.
def choices_made_before() -> dict[str, dict]:
    if not SHORTLIST_CSV_PATH.exists():
        return {}
    with SHORTLIST_CSV_PATH.open(encoding="utf-8") as csv_file:
        return {row["yc_slug"]: row for row in csv.DictReader(csv_file)}


def write_shortlist_csv():
    with engine.connect() as db:
        startups = load_startups(db)
    earlier_choices = choices_made_before()

    csv_rows = []
    for startup in startups:
        passes, reason = check_shortlist_rules(startup)
        earlier = earlier_choices.get(startup["yc_slug"], {})
        csv_rows.append({
            "keep": earlier.get("keep") or ("yes" if passes else "no"),
            "your_reason": earlier.get("your_reason", ""),
            "name": startup["name"],
            "yc_slug": startup["yc_slug"],
            "batch": startup["batch"],
            "team_size": startup["team_size"],
            "industry": startup["industry"],
            "is_hiring": "yes" if startup["is_hiring"] else "no",
            "one_liner": startup["one_liner"],
            "rule_result": ("IN: " if passes else "OUT: ") + reason,
        })
    # Rule passes first, hiring first within them, so the rows worth reviewing are on top.
    csv_rows.sort(key=lambda row: (row["keep"] != "yes", row["is_hiring"] != "yes", -batch_year(row["batch"])))

    SHORTLIST_CSV_PATH.parent.mkdir(exist_ok=True)
    with SHORTLIST_CSV_PATH.open("w", newline="", encoding="utf-8") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        writer.writerows(csv_rows)

    passing_count = sum(row["keep"] == "yes" for row in csv_rows)
    print(f"Wrote {len(csv_rows)} startups to {SHORTLIST_CSV_PATH} ({passing_count} pass the rules).")
    print('Now set "keep" to yes or no for each row, then run: python -m app.cli shortlist --apply')


def selection_for(rule_passed: bool, keep: bool) -> str:
    if rule_passed:
        return "rule_in" if keep else "user_dropped"
    return "user_added" if keep else "rule_out"


def apply_shortlist_csv():
    with SHORTLIST_CSV_PATH.open(encoding="utf-8") as csv_file:
        csv_rows = list(csv.DictReader(csv_file))

    counts: dict[str, int] = {}
    with engine.begin() as db:
        for row in csv_rows:
            rule_passed = row["rule_result"].startswith("IN")
            keep = row["keep"].strip().lower() in ("yes", "y")
            selection = selection_for(rule_passed, keep)
            reason = row["your_reason"].strip() or row["rule_result"].split(": ", 1)[1]
            db.execute(
                text("update startups set selection = :selection, selection_reason = :reason where yc_slug = :yc_slug"),
                {"selection": selection, "reason": reason, "yc_slug": row["yc_slug"]},
            )
            counts[selection] = counts.get(selection, 0) + 1

    kept_count = counts.get("rule_in", 0) + counts.get("user_added", 0)
    print(f"Saved choices. Kept {kept_count} startups. Breakdown: {counts}")
