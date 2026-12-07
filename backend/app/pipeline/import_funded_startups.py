import csv
import re
from pathlib import Path

from sqlalchemy import text

from app.db import engine
from app.pipeline.sources import save_source
from app.text_utils import domain_from_website, make_slug

# Indian startups that raised money recently, picked by hand from a research sheet: each has a named round,
# a news report or the company's own announcement, an India base and named founders.
FUNDED_STARTUPS_CSV = Path(__file__).resolve().parents[3] / "data" / "funded_startups.csv"
LOGO_URL = "https://www.google.com/s2/favicons?domain={domain}&sz=128"


# "Series A (equity plus venture debt)" -> "Series A". A round the news only "reported" has no name to show.
def short_text(value: str) -> str | None:
    value = re.split(r"\s*[(;/]", value)[0].strip()
    return None if not value or value.lower().startswith(("undisclosed", "reported", "funding announcement")) else value


# "Anand Venkatraman; Ramesh Parthasarathy" with "Cofounder & CEO; Cofounder & CTO" -> one title per name.
def founders_with_titles(row: dict) -> list[tuple[str, str]]:
    names = [name.strip() for name in row["contact_name"].split(";") if name.strip()]
    titles = [title.strip() for title in row["contact_role"].split(";") if title.strip()]
    if len(titles) != len(names):
        titles = [re.sub(r"(?i)^(co-?)?founders$", "Founder", titles[0]) if titles else "Founder"] * len(names)
    return list(zip(names, titles))


def save_funded_startup(db, row: dict) -> int:
    domain = domain_from_website(row["website"])
    organization_id = db.execute(
        text("""
        insert into organizations (name, slug, domain, kind) values (:name, :slug, :domain, 'startup')
        on conflict (slug) do update set name = excluded.name, domain = excluded.domain, kind = 'startup'
        returning id
        """),
        {"name": row["name"].strip(), "slug": make_slug(row["name"]), "domain": domain},
    ).scalar()
    return db.execute(
        text("""
        insert into startups (organization_id, origin, one_liner, website, location, is_hiring, logo_url, selection,
                              selection_reason, funding_round, funding_amount, funding_date, funding_source_url, careers_url)
        values (:organization_id, 'funded', :one_liner, :website, :location, :is_hiring, :logo_url, 'rule_in',
                'Funded recently, reported by news or the company', :round, :amount, :date, :news_url, :careers_url)
        on conflict (organization_id) do update set
            one_liner = excluded.one_liner, website = excluded.website, location = excluded.location,
            is_hiring = excluded.is_hiring, funding_round = excluded.funding_round, funding_amount = excluded.funding_amount,
            funding_date = excluded.funding_date, funding_source_url = excluded.funding_source_url,
            careers_url = excluded.careers_url
        returning id
        """),
        {
            "organization_id": organization_id,
            "one_liner": row["what_they_do"].strip(),
            "website": row["website"].strip(),
            # "Bengaluru (HSR Layout) and Wilmington, US" -> "Bengaluru": the first place named is the base.
            "location": re.split(r"\s*[(;/,]|\s+and\s+", row["location_or_remote"])[0].strip(),
            "is_hiring": bool(row["hiring_evidence"].strip()),
            "logo_url": LOGO_URL.format(domain=domain) if domain else None,
            "round": short_text(row["funding_round"]),
            "amount": short_text(row["funding_amount"]),
            "date": row["funding_date"].strip() or None,
            "news_url": row["funding_source_url"].strip() or None,
            "careers_url": row["careers_or_jobs_url"].strip() or None,
        },
    ).scalar()


def save_founders(db, startup_id: int, row: dict):
    # The sheet row is kept as a source, so the startup facts and any address on it can be checked.
    news_source_id = save_source(db, row["funding_source_url"].strip(), "funding_news", "\n".join([
        f"{row['name']}: {row['what_they_do']}",
        f"Funding: {row['funding_round']}, {row['funding_amount']}, {row['funding_date']}",
        f"Hiring: {row['hiring_evidence']}",
        f"Founders: {row['contact_name']} ({row['contact_role']})",
        f"Contact: {row['email']}",
    ]))
    for full_name, title in founders_with_titles(row):
        person_id = db.execute(
            text("""
            insert into people (startup_id, full_name, title, source_id) values (:startup_id, :full_name, :title, :source_id)
            on conflict (startup_id, full_name) do update set title = excluded.title
            returning id
            """),
            {"startup_id": startup_id, "full_name": full_name, "title": title, "source_id": news_source_id},
        ).scalar()
        db.execute(
            text("insert into person_sources (person_id, source_id) values (:person_id, :source_id) on conflict do nothing"),
            {"person_id": person_id, "source_id": news_source_id},
        )


def import_funded_startups():
    with FUNDED_STARTUPS_CSV.open(encoding="utf-8") as sheet:
        rows = [row for row in csv.DictReader(sheet) if row["name"].strip()]
    with engine.begin() as db:
        for row in rows:
            save_founders(db, save_funded_startup(db, row), row)
    founder_count = sum(len(founders_with_titles(row)) for row in rows)
    print(f"Imported {len(rows)} funded startups and {founder_count} founders.")
